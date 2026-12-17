class_name AmbientBadgeArt
extends RefCounted
## Paints the map badges' 192 px cards the way the web paints its canvases
## (drawBadgeCanvas in client-map-3d-unfed-badge-overlay.ts and
## client-map-3d-observatory-cooldown-badge-overlay.ts): shapes are drawn from
## distance fields with a one-pixel soft edge. Each card is painted once, the
## first time a badge needs it, and shared.

const SIZE := 192
## Slot resource -> the icon the web's drawResourceIconOnCanvas uses.
const ICONS := {
	"FOOD": "res://icons/food-96.png",
	"TITANIUM": "res://icons/resources/titanium-96.png",
	"CRYSTAL": "res://icons/simple/crystal.svg",
	"UMBRITE": "res://icons/resources/umbrite-96.png",
}

static var _cache := {}


## A dormant structure's card: parchment rounded square, the resource it
## lacks, a red prohibition slash.
static func dormant(resource: String) -> Texture2D:
	var key := "dormant:" + resource
	if not _cache.has(key):
		var image := _blank()
		var pad := 12.0
		var radius := 28.0
		_paint(image, func(p: Vector2) -> float: return _round_rect(p, Vector2(pad, pad), Vector2(SIZE - pad, SIZE - pad), radius), Color("f3e2a8"), Color("8a6418"), 6.0)
		var icon := _icon(resource, int(SIZE * 0.66))
		if icon != null:
			image.blend_rect(icon, Rect2i(Vector2i.ZERO, icon.get_size()), Vector2i((SIZE - icon.get_width()) / 2, (SIZE - icon.get_height()) / 2))
		var margin := 26.0
		_stroke(image, [Vector2(SIZE - margin, margin), Vector2(margin, SIZE - margin)], 14.0, Color("c94a38"))
		_cache[key] = ImageTexture.create_from_image(_mipmapped(image))
	return _cache[key]


## The Aether Tower cooldown card: pale blue disc, dark blue hourglass (the
## web's "⧗" glyph: two filled triangles tip to tip).
static func cooldown() -> Texture2D:
	if not _cache.has("cooldown"):
		var image := _blank()
		var c := SIZE / 2.0
		_paint(image, func(p: Vector2) -> float: return p.distance_to(Vector2(c, c)) - (c - 14.0), Color("bfe8ff"), Color("1f5d7a"), 8.0)
		var half_w := SIZE * 0.17
		var half_h := SIZE * 0.24
		var mid := c + SIZE * 0.02
		_paint(image, func(p: Vector2) -> float:
			return minf(_triangle(p, Vector2(c - half_w, mid - half_h), Vector2(c + half_w, mid - half_h), Vector2(c, mid)),
				_triangle(p, Vector2(c - half_w, mid + half_h), Vector2(c + half_w, mid + half_h), Vector2(c, mid))), Color("1f5d7a"))
		_cache["cooldown"] = ImageTexture.create_from_image(_mipmapped(image))
	return _cache["cooldown"]


## A tower in siphon mode: dark red disc, cyan double spiral.
static func siphon() -> Texture2D:
	if not _cache.has("siphon"):
		var image := _blank()
		var c := SIZE / 2.0
		_paint(image, func(p: Vector2) -> float: return p.distance_to(Vector2(c, c)) - (c - 14.0), Color("5a0f1c"), Color("ff6d73"), 8.0)
		var spiral: Array = []
		for step in 61:
			var t := step / 60.0
			var r := (c - 34.0) * (1.0 - t * 0.85)
			spiral.append(Vector2(c + cos(t * PI * 4.0) * r, c + sin(t * PI * 4.0) * r))
		_stroke(image, spiral, 10.0, Color("46f0d2"))
		_cache["siphon"] = ImageTexture.create_from_image(_mipmapped(image))
	return _cache["siphon"]


static func _blank() -> Image:
	return Image.create_empty(SIZE, SIZE, false, Image.FORMAT_RGBA8)


static func _mipmapped(image: Image) -> Image:
	image.generate_mipmaps()
	return image


## Fills where sdf < 0, and strokes a band `stroke_width` wide on the edge.
static func _paint(image: Image, sdf: Callable, fill: Color, stroke := Color.TRANSPARENT, stroke_width := 0.0) -> void:
	for y in SIZE:
		for x in SIZE:
			var d: float = sdf.call(Vector2(x + 0.5, y + 0.5))
			if d > stroke_width * 0.5 + 1.0:
				continue
			var under := image.get_pixel(x, y)
			var inside := clampf(0.5 - d, 0.0, 1.0)
			var out := _over(under, Color(fill, fill.a * inside))
			if stroke_width > 0.0:
				var band := clampf(stroke_width * 0.5 + 0.5 - absf(d), 0.0, 1.0)
				out = _over(out, Color(stroke, stroke.a * band))
			image.set_pixel(x, y, out)


## A round-capped polyline `width` pixels wide; each segment only visits the
## pixels near it.
static func _stroke(image: Image, points: Array, width: float, color: Color) -> void:
	var cover := PackedFloat32Array()
	cover.resize(SIZE * SIZE)
	var reach := width * 0.5 + 1.0
	for i in points.size() - 1:
		var a: Vector2 = points[i]
		var b: Vector2 = points[i + 1]
		for y in range(maxi(0, floori(minf(a.y, b.y) - reach)), mini(SIZE, ceili(maxf(a.y, b.y) + reach))):
			for x in range(maxi(0, floori(minf(a.x, b.x) - reach)), mini(SIZE, ceili(maxf(a.x, b.x) + reach))):
				var c := clampf(width * 0.5 + 0.5 - _segment(Vector2(x + 0.5, y + 0.5), a, b), 0.0, 1.0)
				cover[y * SIZE + x] = maxf(cover[y * SIZE + x], c)
	for y in SIZE:
		for x in SIZE:
			if cover[y * SIZE + x] > 0.0:
				image.set_pixel(x, y, _over(image.get_pixel(x, y), Color(color, color.a * cover[y * SIZE + x])))


static func _over(under: Color, top: Color) -> Color:
	var a := top.a + under.a * (1.0 - top.a)
	if a <= 0.0:
		return Color(0, 0, 0, 0)
	return Color((top.r * top.a + under.r * under.a * (1.0 - top.a)) / a, (top.g * top.a + under.g * under.a * (1.0 - top.a)) / a, (top.b * top.a + under.b * under.a * (1.0 - top.a)) / a, a)


static func _round_rect(p: Vector2, low: Vector2, high: Vector2, radius: float) -> float:
	var centre := (low + high) * 0.5
	var half := (high - low) * 0.5 - Vector2(radius, radius)
	var q := (p - centre).abs() - half
	return Vector2(maxf(q.x, 0.0), maxf(q.y, 0.0)).length() + minf(maxf(q.x, q.y), 0.0) - radius


static func _segment(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var t := clampf((p - a).dot(ab) / ab.length_squared(), 0.0, 1.0)
	return p.distance_to(a + ab * t)


static func _triangle(p: Vector2, a: Vector2, b: Vector2, c: Vector2) -> float:
	var edges := [[a, b], [b, c], [c, a]]
	var nearest := INF
	var sign_all := 0
	for edge: Array in edges:
		nearest = minf(nearest, _segment(p, edge[0], edge[1]))
		var cross: float = (edge[1] - edge[0]).cross(p - edge[0])
		sign_all += 1 if cross > 0.0 else -1
	return -nearest if absi(sign_all) == 3 else nearest


static func _icon(resource: String, pixels: int) -> Image:
	var path: String = ICONS.get(resource, "")
	if path == "":
		return null
	var image: Image = null
	if path.ends_with(".svg"):
		image = Image.new()
		var source := FileAccess.get_file_as_string(path)
		if image.load_svg_from_string(source, 1.0) != OK:
			return null
	elif ResourceLoader.exists(path):
		var texture: Texture2D = load(path)
		image = texture.get_image()
	if image == null or image.is_empty():
		return null
	if image.is_compressed():
		image.decompress()
	image.convert(Image.FORMAT_RGBA8)
	var scale := float(pixels) / maxf(image.get_width(), image.get_height())
	image.resize(maxi(1, roundi(image.get_width() * scale)), maxi(1, roundi(image.get_height() * scale)), Image.INTERPOLATE_LANCZOS)
	return image
