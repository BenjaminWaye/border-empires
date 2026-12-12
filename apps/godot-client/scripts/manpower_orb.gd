class_name ManpowerOrb
extends Control
## The manpower orb: the fill level is the pool.

var current := 9045
var capacity := 870


func _init() -> void:
	custom_minimum_size = Vector2(132, 132)
	mouse_filter = Control.MOUSE_FILTER_STOP


func set_pool(new_current: int, new_capacity: int) -> void:
	current = new_current
	capacity = new_capacity
	queue_redraw()


func _draw() -> void:
	var centre := size * 0.5
	var radius := minf(size.x, size.y) * 0.5 - 2.0
	draw_circle(centre, radius, HudKit.PANEL)
	# Fill: the part of the disc below the level line.
	var level := clampf(float(current) / maxf(capacity, 1.0), 0.0, 1.0)
	var top := centre.y + radius - level * radius * 2.0
	var points := PackedVector2Array()
	for step in 65:
		var angle := TAU * step / 64.0
		var point := centre + Vector2(cos(angle), sin(angle)) * (radius - 1.0)
		point.y = maxf(point.y, top)
		points.append(point)
	draw_colored_polygon(points, Color(0.62, 0.68, 0.62, 0.92))
	draw_arc(centre, radius, 0.0, TAU, 96, Color(0.1, 0.08, 0.05), 7.0, true)
	draw_arc(centre, radius + 3.0, 0.0, TAU, 96, HudKit.GILT, 1.5, true)
	_text("MANPOWER", HudKit.title_font, 9, centre.y - 22.0, HudKit.GOLD)
	_text(_grouped(current), HudKit.mono_bold_font, 24, centre.y + 8.0, Color.WHITE)
	_text("Capacity %s" % _grouped(capacity), HudKit.mono_font, 11, centre.y + 27.0, Color(1, 1, 1, 0.9))


func _grouped(value: int) -> String:
	var text := str(value)
	return text if text.length() < 4 else "%s,%s" % [text.left(text.length() - 3), text.right(3)]


func _text(text: String, font: Font, font_size: int, baseline: float, color: Color) -> void:
	var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	draw_string_outline(font, Vector2((size.x - width) * 0.5, baseline), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 3, Color(0, 0, 0, 0.55))
	draw_string(font, Vector2((size.x - width) * 0.5, baseline), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)
