class_name HudDoneLamp
extends Control
## The "I'm done" crown (client-hud-v2-done-crown.ts): the manpower orb's own
## frame swelling at the top to hold a lamp and the words, curved along it,
## inside one outline round the orb. Once nothing is left to do the lamp and
## the whole frame light together. This control is a square centred on the
## orb, but only the crown's own shape takes presses.

signal pressed

const WORDS := "I'm done"
## The orb's rim circle: r 86 in its 180 box (ManpowerOrb).
const RIM := 86.0 / 180.0
const GAP := 7.0
const PAD := 5.0
## Radians over which the frame rises from the rim to the crown, each side.
const SHOULDER := 0.4189

var lit := false
var _compact := false
var _hover := false


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	tooltip_text = WORDS
	set_meta("covers", func(point: Vector2) -> bool: return _has_point(point - global_position))
	mouse_entered.connect(func() -> void: _set_hover(true))
	mouse_exited.connect(func() -> void: _set_hover(false))
	gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			accept_event()
			pressed.emit())


func _set_hover(on: bool) -> void:
	_hover = on
	queue_redraw()


func set_lit(on: bool) -> void:
	if on != lit:
		lit = on
		queue_redraw()


## Centres the crown on the orb.
func fit(orb: ManpowerOrb) -> void:
	if orb.compact != _compact or size.x == 0.0:
		_compact = orb.compact
		size = Vector2.ONE * (_rim() + _hit()) * 2.0
		queue_redraw()
	position = orb.position + orb.size * 0.5 - size * 0.5


func _rim() -> float:
	return (84.0 if _compact else 144.0) * RIM


func _band() -> float:
	return 24.0 if _compact else 27.0


## How far out from the rim a press still counts: 44px of target on a phone.
func _hit() -> float:
	return 44.0 if _compact else 40.0


func _font_size() -> int:
	return 11 if _compact else 13


func _lamp() -> float:
	return 6.5 if _compact else 7.5


func _words_width() -> float:
	return HudKit.title_font.get_string_size(WORDS, HORIZONTAL_ALIGNMENT_LEFT, -1, _font_size()).x


func _mid() -> float:
	return _rim() + _band() * 0.5


## The band's ends in radians clockwise from the top. The phone orb is too near the screen's edge for a centred crown.
func _ends() -> Vector2:
	var half := (PAD * 2.0 + _lamp() * 2.0 + GAP + _words_width()) / _mid() * 0.5
	var centre := deg_to_rad(-12.0) if _compact else 0.0
	return Vector2(centre - half, centre + half)


func _at(radius: float, angle: float) -> Vector2:
	return size * 0.5 + Vector2(sin(angle), -cos(angle)) * radius


func _has_point(point: Vector2) -> bool:
	var from := point - size * 0.5
	var angle := atan2(from.x, -from.y)
	var ends := _ends()
	return from.length() >= _rim() and from.length() <= _rim() + _hit() and angle >= ends.x - 0.17 and angle <= ends.y + 0.17


## The crown's outer edge, left shoulder to right.
func _crown_edge() -> PackedVector2Array:
	var ends := _ends()
	var rim := _rim()
	var top := rim + _band()
	var ease_by := SHOULDER * 0.45
	var reach := 1.0 / cos(ease_by)
	var out := PackedVector2Array()
	for step in 13:
		out.append(_at(rim, ends.x - SHOULDER).bezier_interpolate(_at(rim * reach, ends.x - SHOULDER + ease_by), _at(top * reach, ends.x - ease_by), _at(top, ends.x), step / 12.0))
	for step in range(1, 24):
		out.append(_at(top, lerpf(ends.x, ends.y, step / 24.0)))
	for step in 13:
		out.append(_at(top, ends.y).bezier_interpolate(_at(top * reach, ends.y + ease_by), _at(rim * reach, ends.y + SHOULDER - ease_by), _at(rim, ends.y + SHOULDER), step / 12.0))
	return out


func _process(_delta: float) -> void:
	if lit and is_visible_in_tree():
		queue_redraw()  # the slow glow


func _draw() -> void:
	var rim := _rim()
	var ends := _ends()
	var glow := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 2800.0 * TAU)
	var edge := _crown_edge()
	var fill := edge.duplicate()
	for step in 25:  # down to just inside the rim, over the orb's own rim line
		fill.append(_at(rim - 2.0, lerpf(ends.y + SHOULDER, ends.x - SHOULDER, step / 24.0)))
	draw_colored_polygon(fill, HudKit.INK_SOLID)
	# One outline: the crown, then the rest of the rim.
	var line := edge.duplicate()
	for step in range(1, 65):
		line.append(_at(rim, lerpf(ends.y + SHOULDER, ends.x - SHOULDER + TAU, step / 64.0)))
	if lit:
		for ring in 4:
			draw_polyline(line, Color(1.0, 0.78, 0.35, 0.1 + 0.08 * glow), 3.0 + ring * 3.0, true)
	draw_polyline(line, HudKit.GOLD_HI if lit or _hover else HudKit.GOLD, 2.5 if _hover else 1.5, true)
	var bulb := _at(_mid(), ends.x + (PAD + _lamp()) / _mid())
	if lit:
		for ring in 3:
			draw_circle(bulb, _lamp() + 2.0 + ring * (1.5 + glow), Color(1.0, 0.78, 0.35, 0.18))
	draw_circle(bulb, _lamp() + 0.75, Color("fff3c4") if lit else HudKit.GOLD)
	draw_circle(bulb, _lamp() - 0.75, Color("e0a03a") if lit else Color("1c160f"))
	draw_circle(bulb - Vector2(0.6, 0.9), _lamp() * 0.66, Color("ffd873") if lit else Color("2f271b"))
	draw_circle(bulb - Vector2(1.4, 1.9), _lamp() * 0.3, Color("fffbe6") if lit else Color("6b5a3e"))
	_draw_words(ends.x + (PAD + _lamp() * 2.0 + GAP) / _mid())


## Each letter turned to stand on the band.
func _draw_words(angle: float) -> void:
	var points := _font_size()
	var base := _mid() - points * 0.35  # capitals are ~0.7em tall
	for glyph: String in WORDS.split(""):
		var wide := HudKit.title_font.get_string_size(glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, points).x
		var middle := angle + wide * 0.5 / _mid()
		draw_set_transform(_at(base, middle), middle)
		draw_string(HudKit.title_font, Vector2(-wide * 0.5, 0.0), glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, points, HudKit.GOLD_HI if lit else HudKit.TEXT)
		angle += wide / _mid()
	draw_set_transform(Vector2.ZERO)
