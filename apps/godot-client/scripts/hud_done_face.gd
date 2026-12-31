class_name HudDoneFace
extends Control
## The button filling the middle of the manpower orb (doneFaceHtml in
## client-hud-v2-done.ts): the next thing to do, or "I'm done" once there is
## none to offer, all gold when nothing is left at all. A child of the orb,
## drawn behind its ring and plate.

signal pressed

## {icon, word, sub} from HudDoneData.face; empty for "I'm done".
var next := {}
var lit := false
var _hover := false
var _fill := GradientTexture2D.new()


func _init() -> void:
	show_behind_parent = true
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_fill.fill = GradientTexture2D.FILL_RADIAL
	_fill.fill_from = Vector2(0.4, 0.28)
	_fill.fill_to = Vector2(0.4, 1.05)
	_fill.gradient = Gradient.new()
	_paint()
	mouse_entered.connect(_set_hover.bind(true))
	mouse_exited.connect(_set_hover.bind(false))
	gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			accept_event()
			pressed.emit())


func _set_hover(on: bool) -> void:
	_hover = on
	queue_redraw()


func show_state(new_next: Dictionary, new_lit: bool, title: String) -> void:
	tooltip_text = title
	if new_next == next and new_lit == lit:
		return
	next = new_next
	lit = new_lit
	_paint()
	queue_redraw()


func _paint() -> void:
	var stops: Array = [Color("54411f"), Color("1c150c"), Color("1c150c")]
	if lit:
		stops = [Color("fff6cf"), Color("ffd467"), Color("c98422")]
	elif next.get("icon", "") == "attack":
		stops = [Color("b8402f"), Color("3d110c"), Color("3d110c")]
	_fill.gradient.offsets = PackedFloat32Array([0.0, 0.45 if lit else 0.8, 1.0])
	_fill.gradient.colors = PackedColorArray(stops)


func fit(orb: ManpowerOrb) -> void:
	var wide := orb.size.x * 0.755
	if size.x != wide:
		size = Vector2(wide, wide)
		queue_redraw()
	position = (orb.size - size) * 0.5


## Inside the circle, except where the orb's plate lies over it.
func _has_point(point: Vector2) -> bool:
	if point.distance_to(size * 0.5) > size.x * 0.5:
		return false
	var orb := get_parent() as ManpowerOrb
	return orb == null or not orb.plate_rect().has_point(point + position)


func _draw() -> void:
	var phone := size.x < 90.0
	var points := PackedVector2Array()
	var uvs := PackedVector2Array()
	for step in 64:
		var on := Vector2.from_angle(TAU * step / 64.0) * 0.5 + Vector2(0.5, 0.5)
		points.append(on * size)
		uvs.append(on)
	draw_colored_polygon(points, Color(1.2, 1.2, 1.2) if _hover else Color.WHITE, uvs, _fill)
	if next.is_empty():
		var big := 13 if phone else 18
		_words("I'm done", HudKit.title_font, big, size.y * 0.5 + big * 0.35 - (4.0 if phone else 5.0), Color("3a2506") if lit else HudKit.GOLD_HI)
		return
	var side := 26.0 if phone else 34.0
	var top := (size.y - side) * 0.5 - (11.0 if phone else 23.0)
	var icon := HudKit.icon("actions/%s.svg" % next["icon"], int(side)).texture
	if icon != null:
		draw_texture_rect(icon, Rect2(Vector2((size.x - side) * 0.5, top), Vector2(side, side)), false)
	var points_word := 10 if phone else 14
	var base := top + side + (11.0 if phone else 16.0)
	_words(String(next["word"]), HudKit.title_font, points_word, base, Color("fff3d6"))
	if not phone:
		_words(String(next["sub"]), HudKit.body_regular_font, 12, base + 15.0, Color("e6d8b4"), 92.0)


func _words(words: String, font: Font, points: int, baseline: float, tint: Color, widest := -1.0) -> void:
	var line := TextLine.new()
	line.add_string(words, font, points)
	if widest > 0.0:
		line.width = widest
		line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var wide := minf(line.get_line_width(), widest) if widest > 0.0 else line.get_line_width()
	line.draw(get_canvas_item(), Vector2((size.x - wide) * 0.5, baseline - line.get_line_ascent()), tint)
