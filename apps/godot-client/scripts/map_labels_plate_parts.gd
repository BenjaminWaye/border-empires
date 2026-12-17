class_name MapLabelsPlateParts
extends RefCounted
## The parts of a town plate that take taps (client-town-nameplates.ts/.css):
## the unfed plate's FOOD fix button and the capture mark. Small to look at,
## 44 px to hit, so a near miss on a phone doesn't select the tile under it.

const AMBER := Color("#f0b04f")
const HIT_PX := 44.0
## town-plate-capture-pulse: 1.8 s, six times, a ring growing to 8 px and fading.
const PULSE_S := 1.8
const PULSES := 6


## .town-plate-fix: "Garrison grain ›".
static func fix_button(label: String, on_press: Callable) -> Label:
	var button := HudKit.label(label + " ›", HudKit.mono_bold_font, 10, Color("#ffe9b0"))
	HudKit.track(button, 0.2)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(AMBER, 0.16)
	style.border_color = AMBER
	style.set_border_width_all(1)
	style.content_margin_left = 7
	style.content_margin_right = 7
	style.content_margin_top = 2
	style.content_margin_bottom = 2
	button.add_theme_stylebox_override("normal", style)
	button.custom_minimum_size.y = 20
	button.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	tappable(button, on_press, "")
	return button


## .town-plate-capture-mark: the status badge's round bubble with the sealed
## report, amber-edged, pulsing a few times when it appears.
static func capture_mark(icon_path: String, on_press: Callable) -> Panel:
	var mark := Panel.new()
	mark.custom_minimum_size = Vector2(28, 28)
	mark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	mark.z_index = 1
	var style := StyleBoxFlat.new()
	style.bg_color = Color("#16130e")
	style.border_color = AMBER
	style.set_border_width_all(1)
	style.set_corner_radius_all(14)
	style.anti_aliasing = true
	style.shadow_color = Color(0, 0, 0, 0.55)
	style.shadow_size = 4
	style.shadow_offset = Vector2(0, 4)
	mark.add_theme_stylebox_override("panel", style)
	var icon := HudKit.icon(icon_path, 17)
	icon.position = Vector2(5.5, 5.5)
	icon.size = Vector2(17, 17)
	icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mark.add_child(icon)
	_pulse(mark, 14.0)
	tappable(mark, on_press, "Capture report")
	return mark


## A tap target over `control`, at least HIT_PX square and centred on it.
static func tappable(control: Control, on_press: Callable, tooltip: String) -> void:
	control.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var hit := Control.new()
	hit.mouse_filter = Control.MOUSE_FILTER_STOP
	hit.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	hit.tooltip_text = tooltip
	control.add_child(hit)
	var fit := func() -> void:
		var size := Vector2(maxf(control.size.x, HIT_PX), maxf(control.size.y, HIT_PX))
		hit.size = size
		hit.position = (control.size - size) * 0.5
	control.resized.connect(fit)
	fit.call()
	hit.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			hit.accept_event()
			if not event.pressed and on_press.is_valid():
				on_press.call())


## The amber ring that grows out of the mark and fades, PULSES times.
static func _pulse(mark: Control, radius: float) -> void:
	var ring := Control.new()
	ring.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ring.show_behind_parent = true
	ring.set_meta("t", 0.0)
	mark.add_child(ring)
	ring.draw.connect(func() -> void:
		var t: float = fmod(float(ring.get_meta("t")), 1.0)
		if float(ring.get_meta("t")) >= PULSES:
			return
		# box-shadow 0 0 0 Npx: 0 -> 8 px over 70% of the beat, alpha .6 -> 0.
		var grow := clampf(t / 0.7, 0.0, 1.0)
		var width := 8.0 * (1.0 - pow(1.0 - grow, 2.0))
		if width > 0.1:
			ring.draw_arc(Vector2(radius, radius), radius + width * 0.5, 0.0, TAU, 40, Color(AMBER, 0.6 * (1.0 - grow)), width, true))
	ring.tree_entered.connect(func() -> void:
		if ring.has_meta("started"):
			return
		ring.set_meta("started", true)
		var tween := ring.create_tween()
		tween.tween_method(func(value: float) -> void:
			ring.set_meta("t", value)
			ring.queue_redraw(), 0.0, float(PULSES), PULSE_S * PULSES))
