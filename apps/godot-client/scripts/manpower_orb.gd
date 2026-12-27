class_name ManpowerOrb
extends Control
## The manpower orb as the web HUD draws it (client-hud-v2-orb.ts,
## client-hud-v2-orb.css): a meter round the edge in the House colour, with a
## fainter stretch for the next batch, and a plate at its foot with the pool,
## its capacity and the next batch. The middle is open: HudDoneFace fills it.
## Amber shows manpower held in muster flags and how fast they draw on the pool.

signal pressed

var current := 0
var capacity := 0
var color := Color("d9a441")
var compact := false
## The rim's state: "" plain, "attack", or "lit" with nothing left to do.
var mood := ""
var staged := 0
var drain := 0
## Next refill (epoch ms, -1 unknown), now, the server's fresh next-batch amount (null when stale) and regen.
var _next_at := -1.0
var _now := 0.0
var _batch: Variant = null
var _regen := 0.0


func _init() -> void:
	custom_minimum_size = Vector2(160, 160)
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	gui_input.connect(func(event: InputEvent) -> void:
		if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
			pressed.emit())


func set_pool(new_current: int, new_capacity: int) -> void:
	if new_current == current and new_capacity == capacity:
		return
	current = new_current
	capacity = new_capacity
	queue_redraw()


## Meter colour: the House colour, lifted with white when dark (orbMeterStyle).
func set_color(house: Color) -> void:
	var lum := house.srgb_to_linear().get_luminance()
	var mixed := house if lum >= 0.2 else house.lerp(Color.WHITE, 0.5 if lum < 0.04 else 0.28)
	if mixed != color:
		color = mixed
		queue_redraw()


## Manpower held in muster flags, and what they draw from the pool a minute.
func set_flags(new_staged: float, new_drain: float) -> void:
	if roundi(new_staged) != staged or roundi(new_drain) != drain:
		staged = roundi(new_staged)
		drain = roundi(new_drain)
		queue_redraw()


func set_mood(to: String) -> void:
	if to != mood:
		mood = to
		queue_redraw()


func set_compact(phone: bool) -> void:
	compact = phone
	custom_minimum_size = Vector2(92, 92) if phone else Vector2(160, 160)
	size = custom_minimum_size
	queue_redraw()


func set_refill(next_at: float, now: float, batch: Variant, regen: float) -> void:
	var before := refill_line()
	_next_at = next_at
	_now = now
	_batch = batch
	_regen = regen
	if refill_line() != before:
		queue_redraw()


## formatRefillCountdown: "1h 20m", "45m", "<1m".
static func countdown(ms: float) -> String:
	var minutes := int(ceil(maxf(0.0, ms) / 60000.0))
	if minutes < 1:
		return "<1m"
	if minutes < 60:
		return "%dm" % minutes
	return "%dh" % (minutes / 60) if minutes % 60 == 0 else "%dh %dm" % [minutes / 60, minutes % 60]


## orbRefillLine: "+2.6k bonus", "full", "paused", "next batch 3h 12m", "+50 in 3h 12m".
func refill_line() -> String:
	if current > capacity:
		var over := current - capacity
		if over < 1000:
			return "+%d bonus" % over
		return "+%sk bonus" % (str(floorf(over / 100.0) / 10.0) if over < 10000 else str(over / 1000))
	if current >= capacity and capacity > 0:
		return "full"
	if _next_at < 0.0:
		return ""
	var gain := -1
	if _batch != null:
		gain = int(floorf(maxf(0.0, minf(capacity - current, float(_batch)))))
	if gain <= 0 and _regen <= 0.0:
		return "paused"
	var eta := countdown(_next_at - _now)
	return "next batch %s" % eta if gain <= 0 else "+%s in %s" % [_grouped(gain), eta]


func _process(_delta: float) -> void:
	if (mood == "lit" or drain > 0) and is_visible_in_tree():
		queue_redraw()  # the slow glow, the amber pulse


## The ring and the plate take presses; the middle is the action button's.
func _has_point(point: Vector2) -> bool:
	var plate := plate_rect()
	if compact:
		plate = plate.grow_individual(14, 4, 14, 12)
	var out := point.distance_to(size * 0.5) / (size.x / 180.0)
	return plate.has_point(point) or (out >= 65.0 and out <= 90.0)


func _plate_sizes() -> Array:
	return [14, 0, 0] if compact else [18, 11, 10]


func _figure_width() -> float:
	var sizes := _plate_sizes()
	var wide := HudKit.mono_bold_font.get_string_size(_grouped(current), HORIZONTAL_ALIGNMENT_LEFT, -1, sizes[0]).x
	return wide if compact else wide + 3.0 + HudKit.mono_font.get_string_size("/" + _grouped(capacity), HORIZONTAL_ALIGNMENT_LEFT, -1, sizes[1]).x


## The plate's second line, on desktop: what the flags take, or the next batch.
func _plate_note() -> String:
	if compact:
		return ""
	return "−%s/min → flags" % _grouped(drain) if drain > 0 else refill_line()


func plate_rect() -> Rect2:
	var note := _plate_note()
	var wide := _figure_width()
	if note != "":
		wide = maxf(wide, HudKit.mono_font.get_string_size(note, HORIZONTAL_ALIGNMENT_LEFT, -1, 10).x)
	var box := Vector2(maxf(52.0, wide + 16.0), 20.0) if compact else Vector2(maxf(92.0, wide + 24.0), 40.0 if note != "" else 28.0)
	return Rect2(Vector2((size.x - box.x) * 0.5, size.y + (5.0 if compact else 2.0) - box.y), box)


## An arc over `share` of the meter's 270 degrees, clockwise from lower left, with round ends.
func _meter(radius: float, share: float, tint: Color, wide: float) -> void:
	var from := deg_to_rad(135.0)
	var to := from + deg_to_rad(270.0) * clampf(share, 0.0, 1.0)
	var centre := size * 0.5
	var unit := size.x / 180.0
	if tint.a >= 1.0:
		for angle: float in [from, to]:
			draw_circle(centre + Vector2.from_angle(angle) * radius * unit, wide * 0.5 * unit, tint, true, -1.0, true)
	draw_arc(centre, radius * unit, from, to, 96, tint, wide * unit, true)


func _draw() -> void:
	var unit := size.x / 180.0
	var centre := size * 0.5
	var fill := 0.0 if current <= 0 else (minf(1.0, float(current) / capacity) if capacity > 0 else 1.0)
	var glow := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 2800.0 * TAU)
	draw_arc(centre + Vector2(0, 6) * unit, 80.0 * unit, 0.0, TAU, 96, Color(0, 0, 0, 0.28), 20.0 * unit, true)
	draw_arc(centre, 77.0 * unit, 0.0, TAU, 96, HudKit.INK_SOLID, 24.0 * unit, true)
	var rim := HudKit.GOLD
	if mood == "attack" or fill <= 0.02:
		rim = HudKit.RED_HI if mood == "attack" else HudKit.RED
	elif mood == "lit":
		rim = Color("ffe08a")
	if mood != "":
		for ring in 3:
			draw_arc(centre, 88.5 * unit, 0.0, TAU, 96, Color(rim, 0.1 + (0.08 * glow if mood == "lit" else 0.05)), (6.0 + ring * 5.0) * unit, true)
	draw_arc(centre, 88.5 * unit, 0.0, TAU, 96, rim, (3.0 if mood == "lit" or fill <= 0.02 else 2.0) * unit, true)
	_meter(77.0, 1.0, Color("33291b"), 12.0)
	var gain := 0.0 if _batch == null or capacity <= 0 or current >= capacity else floorf(maxf(0.0, minf(capacity - current, float(_batch))))
	if gain > 0.0:
		_meter(77.0, minf(1.0, (current + gain) / capacity), color.lerp(Color("33291b"), 0.6), 12.0)
	if fill > 0.0:
		_meter(77.0, fill, color, 12.0)
	if staged >= 1 and capacity > 0:
		_meter(86.5, maxf(0.01, float(staged) / capacity), Color(HudKit.AMBER, 0.45 + 0.55 * absf(sin(Time.get_ticks_msec() / 1600.0 * PI)) if drain > 0 else 1.0), 4.0)
	_draw_plate()


func _draw_plate() -> void:
	var plate := plate_rect()
	var style := HudKit.box(HudKit.INK_SOLID, HudKit.GOLD, 0, 12 if compact else 18)
	draw_style_box(style, plate)
	var sizes := _plate_sizes()
	var tint := HudKit.AMBER if drain > 0 else HudKit.TEXT
	var x := (size.x - _figure_width()) * 0.5
	var baseline := plate.position.y + (15.0 if compact else 20.0)
	var value := _grouped(current)
	draw_string(HudKit.mono_bold_font, Vector2(x, baseline), value, HORIZONTAL_ALIGNMENT_LEFT, -1, sizes[0], tint)
	if compact:
		return
	x += HudKit.mono_bold_font.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, sizes[0]).x + 3.0
	draw_string(HudKit.mono_font, Vector2(x, baseline), "/" + _grouped(capacity), HORIZONTAL_ALIGNMENT_LEFT, -1, sizes[1], HudKit.TAN)
	var note := _plate_note()
	if note != "":
		var wide := HudKit.mono_font.get_string_size(note, HORIZONTAL_ALIGNMENT_LEFT, -1, 10).x
		draw_string(HudKit.mono_font, Vector2((size.x - wide) * 0.5, baseline + 13.0), note, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, tint if drain > 0 else Color("f3e6c4"))


func _grouped(value: int) -> String:
	var text := str(absi(value))
	var out := ""
	while text.length() > 3:
		out = "," + text.right(3) + out
		text = text.left(text.length() - 3)
	return ("-" if value < 0 else "") + text + out
