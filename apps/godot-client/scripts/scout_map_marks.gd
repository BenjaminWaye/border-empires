class_name ScoutMapMarks
extends RefCounted
## The scout's drawn map marks, painted once like the web's canvases in
## client-map-3d-scout-drone-stop-numbers.ts: the stop disc (a solid
## #1d8fb5 disc with a light #e8fbff rim, the white number on top is a label)
## and the gold find pin (a round head on a long stem, dark outlined, anchored
## at the stem's foot). Shapes are anti-aliased distance fields.

const SIZE := 128
## Badge height as a fraction of the screen height, at any zoom (web SCREEN_SIZE).
const SCREEN_SIZE := 0.04

static var _cache := {}


## Sprite3D pixel size that makes `texels` cover `fraction` of the screen
## height through a camera with `fov` degrees (fixed_size sprites).
static func pixel_size(fraction: float, texels: float, fov: float) -> float:
	return fraction * 2.0 * tan(deg_to_rad(fov) * 0.5) / texels


static func _over(image: Image, x: int, y: int, color: Color, cover: float) -> void:
	if cover <= 0.0:
		return
	var a := color.a * clampf(cover, 0.0, 1.0)
	var below := image.get_pixel(x, y)
	var out_a := a + below.a * (1.0 - a)
	if out_a <= 0.0:
		return
	var rgb := (Color(color.r, color.g, color.b) * a + Color(below.r, below.g, below.b) * below.a * (1.0 - a)) / out_a
	image.set_pixel(x, y, Color(rgb.r, rgb.g, rgb.b, out_a))


## Fills a disc and/or strokes its edge (canvas arc + fill + stroke).
static func _circle(image: Image, centre: Vector2, radius: float, fill: Color, stroke: Color, width: float) -> void:
	for y in image.get_height():
		for x in image.get_width():
			var d := Vector2(x + 0.5, y + 0.5).distance_to(centre) - radius
			if fill.a > 0.0:
				_over(image, x, y, fill, 0.5 - d)
			if width > 0.0:
				_over(image, x, y, stroke, width * 0.5 + 0.5 - absf(d))


## A round-capped vertical line from y0 to y1 (canvas lineCap "round").
static func _stem(image: Image, cx: float, y0: float, y1: float, color: Color, width: float) -> void:
	for y in image.get_height():
		for x in image.get_width():
			var py := clampf(y + 0.5, y0, y1)
			var d := Vector2(x + 0.5, y + 0.5).distance_to(Vector2(cx, py))
			_over(image, x, y, color, width * 0.5 + 0.5 - d)


static func stop_disc() -> Texture2D:
	if _cache.has("disc"):
		return _cache["disc"]
	var image := Image.create(SIZE, SIZE, false, Image.FORMAT_RGBA8)
	_circle(image, Vector2(SIZE, SIZE) * 0.5, SIZE / 2.0 - 6.0, Color("1d8fb5"), Color("e8fbff"), 8.0)
	var tex := ImageTexture.create_from_image(image)
	_cache["disc"] = tex
	return tex


static func find_pin() -> Texture2D:
	if _cache.has("pin"):
		return _cache["pin"]
	var image := Image.create(SIZE, SIZE * 2, false, Image.FORMAT_RGBA8)
	var cx := SIZE / 2.0
	var head_y := SIZE * 0.42
	_stem(image, cx, head_y, SIZE * 1.96, Color("2a1a06"), 18.0)
	_stem(image, cx, head_y, SIZE * 1.96, Color("f2c14e"), 8.0)
	_circle(image, Vector2(cx, head_y), SIZE * 0.34, Color("f2c14e"), Color("2a1a06"), 7.0)
	_circle(image, Vector2(cx, head_y), SIZE * 0.16, Color("3a2408"), Color.TRANSPARENT, 0.0)
	_circle(image, Vector2(cx - SIZE * 0.05, head_y - SIZE * 0.05), SIZE * 0.05, Color("fff4d2"), Color.TRANSPARENT, 0.0)
	var tex := ImageTexture.create_from_image(image)
	_cache["pin"] = tex
	return tex
