class_name MapLabelsGroundInk
extends RefCounted
## drawNameAlongPath (client-map-name-label-draw.ts) on a Control's canvas:
## the largest size that fits the path's span and the land's thickness, the
## letters spread out (up to max_spacing_em glyph heights per gap), each one
## placed and turned along the path, a parchment halo under dark ink. A name
## too small to read is left out.

static var _widths := {}


static func _width_at_100(font: Font, glyph: String) -> float:
	var key := "%d:%s" % [font.get_instance_id(), glyph]
	if not _widths.has(key):
		_widths[key] = font.get_string_size(glyph, HORIZONTAL_ALIGNMENT_LEFT, -1, 100).x
	return _widths[key]


static func _point_at(line: Array, cumulative: Array, distance: float) -> Array:
	var index := 1
	while index < line.size() - 1 and float(cumulative[index]) < distance:
		index += 1
	var a: Vector2 = line[index - 1]
	var b: Vector2 = line[index]
	var segment: float = cumulative[index] - cumulative[index - 1]
	var t: float = (distance - float(cumulative[index - 1])) / segment if segment > 0.0 else 0.0
	return [a.lerp(b, t), atan2(b.y - a.y, b.x - a.x)]


## line: the path in canvas px; path: {text, height, span} in tiles.
static func draw_path(canvas: Control, line: Array, path: Dictionary, font: Font, fill: Color, alpha: float, max_spacing_em: float, tile_px: float, min_font_px: float, max_font_px: float, halo: Color, halo_em: float) -> bool:
	if alpha <= 0.01:
		return false
	var cumulative: Array = [0.0]
	for i in range(1, line.size()):
		cumulative.append(float(cumulative[i - 1]) + (line[i] as Vector2).distance_to(line[i - 1]))
	var path_px: float = cumulative[cumulative.size() - 1]
	if path_px < 1.0:
		return false
	var available := tile_px * float(path["span"])
	var mid: Vector2 = _point_at(line, cumulative, path_px / 2.0)[0]
	var view := canvas.size
	if mid.x < -available or mid.y < -available or mid.x > view.x + available or mid.y > view.y + available:
		return false
	var glyphs := String(path["text"]).split("")
	var natural := 0.0
	var widths: Array = []
	for glyph in glyphs:
		var w := _width_at_100(font, glyph)
		widths.append(w)
		natural += w
	if natural <= 0.0:
		return false
	var font_px := minf(minf(float(path["height"]) * tile_px, available / natural * 100.0), max_font_px)
	if font_px < min_font_px:
		return false
	var scale := font_px / 100.0
	var natural_px := natural * scale
	var gaps := maxi(1, glyphs.size() - 1)
	var spacing := clampf((available - natural_px) / gaps, 0.0, max_spacing_em * font_px) if glyphs.size() > 1 else 0.0
	var total := natural_px + spacing * (glyphs.size() - 1)
	var cursor := path_px / 2.0 - total / 2.0
	var size := maxi(1, int(round(font_px)))
	var outline := maxi(1, int(round(font_px * halo_em)))
	# textBaseline middle: the glyph box is centred on the path.
	var baseline := (font.get_ascent(size) - font.get_descent(size)) * 0.5
	var ink := Color(fill, alpha)
	var rim := Color(halo, halo.a * alpha)
	for i in glyphs.size():
		var width: float = widths[i] * scale
		var centre := cursor + width / 2.0
		var clamped := clampf(centre, 0.0, path_px)
		var anchor := _point_at(line, cumulative, clamped)
		var angle: float = anchor[1]
		var at: Vector2 = anchor[0] + Vector2(cos(angle), sin(angle)) * (centre - clamped)
		if glyphs[i] != " ":
			canvas.draw_set_transform(at, angle)
			var origin := Vector2(-width / 2.0, baseline)
			canvas.draw_char_outline(font, origin, glyphs[i], size, outline, rim)
			canvas.draw_char(font, origin, glyphs[i], size, ink)
		cursor += width + spacing
	canvas.draw_set_transform(Vector2.ZERO)
	return true
