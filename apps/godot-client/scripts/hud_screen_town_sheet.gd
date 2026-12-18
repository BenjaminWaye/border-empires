class_name HudScreenTownSheet
extends Control
## The Fortify / Siege tier picker (client-structure-tier-sheet.ts and .css,
## the card of client-effort-confirm-sheet-style.css), also used for the
## refinery field choice (refinery-choice-sheet.ts, the same rows): a 340px
## card centred over a dim backdrop, the title, its subtitle, one row per
## option (label and stat, cost, and the reason a greyed one can't be picked),
## and Cancel. A tap on the backdrop or Esc backs out.

const CARD_WIDTH := 340.0
const ROW_EDGE := Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.35)
const ROW_HOVER := Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.12)
const DIM := Color(8 / 255.0, 6 / 255.0, 4 / 255.0, 0.55)
const INK := Color(15 / 255.0, 13 / 255.0, 10 / 255.0, 0.94)
const PARCHMENT := Color("f2e8d3")
const PARCHMENT_MUTED := Color("c9b98f")
const BRASS := Color("f0cf82")
const REASON := Color("e9a08a")

var _on_pick: Callable


## Shows the sheet over `parent`; options are {label, stat, cost, disabled, reason}.
static func show_over(parent: Control, title: String, subtitle: String, options: Array, on_pick: Callable) -> HudScreenTownSheet:
	for child in parent.get_children():
		if child is HudScreenTownSheet:
			child.queue_free()
	var sheet := HudScreenTownSheet.new()
	sheet._on_pick = on_pick
	parent.add_child(sheet)
	sheet._build(title, subtitle, options)
	return sheet


func _build(title: String, subtitle: String, options: Array) -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	z_index = 80
	var dim := ColorRect.new()
	dim.color = DIM
	dim.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed:
			queue_free())
	add_child(dim)
	var card := PanelContainer.new()
	var look := HudKit.box(INK, Color("8a6f35"), 1, 0)
	look.set_content_margin_all(14)
	card.add_theme_stylebox_override("panel", look)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 12)
	var heading := HudKit.label(title, HudKit.title_font, 15, BRASS)
	HudKit.track(heading, 0.9)
	column.add_child(heading)
	if subtitle != "":
		var sub := HudKit.label(subtitle, HudKit.body_regular_font, 13, HudKit.MUTED)
		sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		column.add_child(sub)
	var list := VBoxContainer.new()
	list.add_theme_constant_override("separation", 8)
	for option: Dictionary in options:
		list.add_child(_row(option))
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.add_child(list)
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_child(scroll)
	var cancel := Button.new()
	cancel.text = "Cancel"
	cancel.focus_mode = Control.FOCUS_NONE
	cancel.custom_minimum_size = Vector2(0, 44)
	cancel.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	cancel.add_theme_font_override("font", HudKit.title_font)
	cancel.add_theme_font_size_override("font_size", 13)
	cancel.add_theme_color_override("font_color", HudKit.TAN)
	cancel.add_theme_color_override("font_hover_color", HudKit.TEXT)
	for state: String in ["normal", "hover", "pressed"]:
		var box := HudKit.box(HudKit.WELL, Color("8a6f35") if state != "normal" else HudKit.LINE, 1, 0)
		box.content_margin_left = 18
		box.content_margin_right = 18
		cancel.add_theme_stylebox_override(state, box)
	cancel.pressed.connect(queue_free)
	column.add_child(cancel)
	card.add_child(column)
	add_child(card)
	_card = card
	_scroll = scroll
	_list = list
	var view := get_viewport_rect().size
	position = Vector2.ZERO
	size = view
	dim.position = Vector2.ZERO
	dim.size = view
	card.custom_minimum_size.x = minf(CARD_WIDTH, view.x - 32.0)
	list.custom_minimum_size.x = card.custom_minimum_size.x - 28.0
	_fit.call_deferred()
	get_tree().create_timer(0.05).timeout.connect(_fit)


var _card: PanelContainer
var _scroll: ScrollContainer
var _list: VBoxContainer


## Sizes the card to its rows, scrolling them past the view's height less 32px, and centres it.
func _fit() -> void:
	if not is_instance_valid(_card):
		return
	var view := get_viewport_rect().size
	_scroll.custom_minimum_size.y = 0
	var rest := _card.get_combined_minimum_size().y
	_scroll.custom_minimum_size.y = minf(_list.get_combined_minimum_size().y, maxf(view.y - 32.0 - rest, 60.0))
	_card.reset_size()
	_card.size = _card.get_combined_minimum_size()
	_card.position = ((view - _card.size) * 0.5).round()


func _row(option: Dictionary) -> Button:
	var disabled := bool(option.get("disabled", false))
	var node := Button.new()
	node.focus_mode = Control.FOCUS_NONE
	node.disabled = disabled
	if disabled:
		node.modulate.a = 0.6
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var hot := state in ["hover", "pressed"]
		var box := HudKit.box(ROW_HOVER if hot else Color(0, 0, 0, 0.25), HudKit.GOLD if hot else ROW_EDGE, 1, 4)
		node.add_theme_stylebox_override(state, box)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 3)
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 8)
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var label := HudKit.label(String(option.get("label", "")), HudKit.title_font, 14, BRASS)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	# A flex item's min-width: its longest word.
	for word: String in label.text.split(" "):
		label.custom_minimum_size.x = maxf(label.custom_minimum_size.x, HudKit.title_font.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x + 2.0)
	head.add_child(label)
	head.add_child(HudKit.label(String(option.get("stat", "")), HudKit.body_regular_font, 12, PARCHMENT))
	column.add_child(head)
	for line: Array in [[String(option.get("cost", "")), PARCHMENT_MUTED], [String(option.get("reason", "")) if disabled else "", REASON]]:
		if line[0] != "":
			var text := HudKit.label(line[0], HudKit.body_regular_font, 12, line[1])
			text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			column.add_child(text)
	var pad := MarginContainer.new()
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for side: Array in [["left", 10], ["right", 10], ["top", 8], ["bottom", 8]]:
		pad.add_theme_constant_override("margin_" + side[0], side[1])
	pad.add_child(column)
	node.add_child(pad)
	pad.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var fit := func() -> void: node.custom_minimum_size.y = pad.get_combined_minimum_size().y
	pad.minimum_size_changed.connect(fit)
	node.resized.connect(fit)
	fit.call()
	node.pressed.connect(func() -> void:
		queue_free()
		_on_pick.call(option))
	return node


func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		queue_free()
