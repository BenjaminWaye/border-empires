class_name HudScreenAfcPick
extends Control
## The resource pick an upgrade with a chosen-resource slot grant asks before
## it installs (client-trickle-pick-modal.ts, styled by
## client-steampunk-settings-style.css .trickle-pick-*): a dimmed overlay with
## a card, one button per resource and Cancel. Escape, Cancel or a click on
## the overlay cancel; `done` carries the resource, or "" when cancelled.

signal done(resource: String)

const FLAVOR := {"TITANIUM": "Forge & fort upkeep", "UMBRITE": "Outpost upkeep & army logistics", "CRYSTAL": "Research, Aether Towers"}
const MUTED := Color(0.741, 0.659, 0.502)
const OPTION_FILL := Color(0.078, 0.063, 0.039, 0.7)

var _finished := false


## `resources` in offer order; the first is focused, like the web's default.
## It sits on its own canvas layer above the HUD, like the web's z-index 9999.
static func open(from: Node, upgrade_name: String, resources: Array, slots: int) -> HudScreenAfcPick:
	var layer := CanvasLayer.new()
	layer.layer = 100
	from.get_tree().root.add_child(layer)
	var pick := HudScreenAfcPick.new()
	pick.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	pick.mouse_filter = Control.MOUSE_FILTER_STOP
	layer.add_child(pick)
	pick._build(upgrade_name, resources, slots)
	return pick


func _build(upgrade_name: String, resources: Array, slots: int) -> void:
	var shade := ColorRect.new()
	shade.color = Color(0.031, 0.039, 0.071, 0.72)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(shade)
	gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			_finish(""))
	var centre := CenterContainer.new()
	centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	centre.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(centre)
	var card := PanelContainer.new()
	var face := StyleBoxEmpty.new()
	face.content_margin_left = 22
	face.content_margin_right = 22
	face.content_margin_top = 20
	face.content_margin_bottom = 18
	card.add_theme_stylebox_override("panel", face)
	var rim := HudKit.box(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 0, 10)
	rim.draw_center = false
	rim.shadow_color = Color(0, 0, 0, 0.55)
	rim.shadow_size = 20
	rim.shadow_offset = Vector2(0, 14)
	card.draw.connect(func() -> void:
		_draw_wash(card)
		card.draw_style_box(rim, Rect2(Vector2.ZERO, card.size)))
	card.custom_minimum_size.x = minf(480.0, get_viewport_rect().size.x - 32.0)
	card.mouse_filter = Control.MOUSE_FILTER_STOP
	centre.add_child(card)
	var column := HudKit.column(0)
	card.add_child(column)
	var title := HudScreenAfcKit.text(upgrade_name, 18, HudScreenAfcKit.BRASS_100, HudKit.title_font)
	HudKit.track(title, 0.18)
	column.add_child(_spaced(title, 6))
	var lead := RichTextLabel.new()
	lead.bbcode_enabled = true
	lead.fit_content = true
	lead.scroll_active = false
	lead.mouse_filter = Control.MOUSE_FILTER_IGNORE
	lead.add_theme_font_override("normal_font", HudKit.body_regular_font)
	lead.add_theme_font_override("bold_font", HudScreenAfcKit.bold_font)
	lead.add_theme_font_size_override("normal_font_size", 13)
	lead.add_theme_font_size_override("bold_font_size", 13)
	lead.add_theme_color_override("default_color", MUTED)
	lead.text = "Pick one resource. The chosen resource will grant a free logistics slot — this choice is [b]locked[/b] the moment you confirm a domain."
	column.add_child(_spaced(lead, 10))
	var first: Button = null
	for i in resources.size():
		var option := _option(String(resources[i]), slots)
		column.add_child(_spaced(option, 12 if i == resources.size() - 1 else 6))
		if first == null:
			first = option
	var actions := HudKit.row(8)
	actions.alignment = BoxContainer.ALIGNMENT_END
	var cancel := Button.new()
	cancel.text = "Cancel"
	cancel.add_theme_font_override("font", HudKit.body_regular_font)
	cancel.add_theme_font_size_override("font_size", 13)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var box := HudKit.box(Color.TRANSPARENT, HudScreenAfcKit.BRASS_700, 0, 6)
		box.content_margin_left = 14
		box.content_margin_right = 14
		box.content_margin_top = 8
		box.content_margin_bottom = 8
		cancel.add_theme_stylebox_override(state, box)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		cancel.add_theme_color_override(state, MUTED)
	cancel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	cancel.pressed.connect(func() -> void: _finish(""))
	actions.add_child(cancel)
	column.add_child(actions)
	if first != null:
		first.grab_focus.call_deferred()


## .trickle-pick-option: resource name, "+N slot", and what it feeds.
func _option(resource: String, slots: int) -> Button:
	var option := Button.new()
	option.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var box := HudKit.box(OPTION_FILL, HudScreenAfcKit.BRASS_300 if state in ["hover", "focus"] else HudScreenAfcKit.BRASS_700, 0, 8)
		option.add_theme_stylebox_override(state, box)
	var pad := MarginContainer.new()
	pad.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for side: Array in [["margin_left", 12], ["margin_right", 12], ["margin_top", 10], ["margin_bottom", 10]]:
		pad.add_theme_constant_override(side[0], side[1])
	var lines := HudKit.column(2)
	lines.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var head := HudKit.row(0)
	head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var name := HudKit.label(resource + " ", HudScreenAfcKit.semi_font, 14, MUTED)
	HudKit.track(name, 0.28)
	head.add_child(name)
	head.add_child(HudKit.label("+%d slot%s" % [slots, "" if slots == 1 else "s"], HudKit.body_regular_font, 14, MUTED))
	lines.add_child(head)
	if FLAVOR.has(resource):
		lines.add_child(HudKit.label(String(FLAVOR[resource]), HudKit.body_regular_font, 12, MUTED))
	pad.add_child(lines)
	option.add_child(pad)
	option.custom_minimum_size.y = 62 if FLAVOR.has(resource) else 42
	option.pressed.connect(func() -> void: _finish(resource))
	return option


## --sp-panel-bg (175deg, near vertical) inside the card's 10px corners.
static func _draw_wash(card: Control) -> void:
	var top := Color(0.169, 0.125, 0.082, 0.96)
	var bottom := Color(0.078, 0.063, 0.039, 0.98)
	var points := PackedVector2Array()
	var colors := PackedColorArray()
	var r := 10.0
	var size := card.size
	for corner: Array in [[Vector2(size.x - r, r), -90.0], [Vector2(size.x - r, size.y - r), 0.0], [Vector2(r, size.y - r), 90.0], [Vector2(r, r), 180.0]]:
		for step in 9:
			var angle := deg_to_rad(float(corner[1]) + step * 10.0)
			var point: Vector2 = corner[0] + Vector2(cos(angle), sin(angle)) * r
			points.append(point)
			colors.append(top.lerp(bottom, clampf(point.y / maxf(size.y, 1.0), 0.0, 1.0)))
	card.draw_polygon(points, colors)


func _spaced(node: Control, below: int) -> MarginContainer:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_bottom", below)
	wrap.add_child(node)
	return wrap


func _input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		_finish("")


func _finish(resource: String) -> void:
	if _finished:
		return
	_finished = true
	done.emit(resource)
	get_parent().queue_free()
