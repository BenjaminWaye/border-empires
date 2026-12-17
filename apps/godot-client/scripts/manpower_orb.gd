class_name ManpowerOrb
extends Control
## The manpower orb as the web HUD draws it (client-hud-v2-orb.ts,
## client-hud-v2.css): a 144px glass globe (84px on a phone) filled with the
## House colour to the pool's share of capacity, "Manpower", the pool,
## "/ cap" ("Capacity cap" when above it) and "+2.6k bonus" or "full".

signal pressed

var current := 0
var capacity := 0
var color := Color("b8893d")
var compact := false
## Next refill (epoch ms, -1 unknown), now, the server's fresh next-batch amount (null when stale) and regen.
var _next_at := -1.0
var _now := 0.0
var _batch: Variant = null
var _regen := 0.0


func _init() -> void:
	custom_minimum_size = Vector2(144, 144)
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


## Liquid colour: the House colour mixed toward black, or white when dark (orbLiquidStyle).
func set_color(house: Color) -> void:
	var lum := house.get_luminance()
	var mixed := house.lerp(Color.WHITE, 0.45) if lum < 0.04 else house.lerp(Color.BLACK, 0.45 if lum > 0.4 else 0.25)
	if mixed != color:
		color = mixed
		queue_redraw()


func set_compact(phone: bool) -> void:
	compact = phone
	custom_minimum_size = Vector2(84, 84) if phone else Vector2(144, 144)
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


## True for the full / bonus states, the only line a phone keeps in the orb.
func _state_line() -> bool:
	return current > capacity or (current >= capacity and capacity > 0)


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


func _draw() -> void:
	var unit := size.x / 180.0
	var centre := size * 0.5
	var fill := 0.0 if current <= 0 else (minf(1.0, float(current) / capacity) if capacity > 0 else 1.0)
	draw_circle(centre + Vector2(0, 8) * unit, 88.0 * unit, Color(0, 0, 0, 0.25))
	draw_circle(centre, 86.0 * unit, HudKit.INK_SOLID)
	draw_arc(centre, 86.0 * unit, 0.0, TAU, 96, HudKit.RED if fill <= 0.02 else HudKit.EDGE, (3.0 if fill <= 0.02 else 2.0) * unit, true)
	draw_circle(centre, 74.0 * unit, Color("14110d"))
	# The liquid: the glass below a level line (170 - fill * 150 in the 180 box).
	if fill > 0.0:
		var level := (170.0 - fill * 150.0) * unit
		var points := PackedVector2Array()
		for step in 97:
			var angle := TAU * step / 96.0
			var point := centre + Vector2(cos(angle), sin(angle)) * 74.0 * unit
			point.y = maxf(point.y, level)
			points.append(point)
		draw_colored_polygon(points, color)
	draw_arc(centre, 74.0 * unit, 0.0, TAU, 96, HudKit.GOLD, 1.5 * unit, true)
	var lines: Array = []
	if not compact:
		lines.append(["Manpower", HudKit.title_font, 11, HudKit.GOLD, 1.76])
	lines.append([_grouped(current), HudKit.mono_bold_font, 18 if compact else 26, HudKit.TEXT, 0.0])
	var cap_word := ("Cap " if compact else "Capacity ") if current > capacity else "/ "
	lines.append([cap_word + _grouped(capacity), HudKit.mono_font, 10 if compact else 12, HudKit.TEXT, 0.0])
	var refill := refill_line()
	if refill != "" and (not compact or _state_line()):
		lines.append([refill, HudKit.mono_font, 9 if compact else 11, Color("f3e6c4"), 0.0])
	var heights: Array = []
	var total := 0.0
	for line: Array in lines:
		var height := float(line[2]) * 1.15
		heights.append(height)
		total += height
	var y := centre.y - total * 0.5
	for index in lines.size():
		var line: Array = lines[index]
		var font: Font = line[1]
		_text(line[0], font, line[2], y + float(line[2]) * 0.95, line[3], line[4])
		y += heights[index]


func _grouped(value: int) -> String:
	var text := str(absi(value))
	var out := ""
	while text.length() > 3:
		out = "," + text.right(3) + out
		text = text.left(text.length() - 3)
	return ("-" if value < 0 else "") + text + out


func _text(text: String, font: Font, font_size: int, baseline: float, tint: Color, spacing: float) -> void:
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x + spacing * maxf(text.length() - 1, 0)
	var x := (size.x - width) * 0.5
	var glyphs: Array = [text] if spacing <= 0.0 else Array(text.split(""))
	for glyph: String in glyphs:
		draw_string_outline(font, Vector2(x, baseline + 1), glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 3, Color(0, 0, 0, 0.6))
		draw_string(font, Vector2(x, baseline), glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, tint)
		x += font.get_string_size(glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x + spacing
