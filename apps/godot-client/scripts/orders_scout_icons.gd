class_name OrdersScoutIcons
extends RefCounted
## The scout drone HUD's line icons (client-scout-drone-icons.ts), the same SVG
## drawn in the colour the web's `currentColor` takes, and the resource art the
## report chips use (client-resource-icons.ts).

const FIST_SILHOUETTE := "M-28 -20Q-29 -40 -19 -40Q-13 -41 -11 -36Q-9 -44 1 -43Q8 -42 9 -36Q12 -42 19 -40Q25 -38 25 -31Q31 -33 32 -25Q33 -6 25 8L18 16L21 50L-19 50L-16 16Q-31 8 -32 -6Q-33 -16 -28 -20Z"
const FIST_CUTS := "M-11 -35L-10 -20M9 -35L8 -20M25 -30L24 -18M-29 -14Q-12 -22 6 -16Q11 -14 9 -9M-27 -2Q-10 -4 9 -9M-14 17Q2 20 17 17"

const DRONE := "<path d=\"M2.5 7h6M15.5 7h6\"/><path d=\"M5.5 7v3h13V7\"/><rect x=\"8\" y=\"10\" width=\"8\" height=\"6\" rx=\"2.5\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12\" cy=\"13\" r=\"1.4\" fill=\"#0b1720\" stroke=\"none\"/><path d=\"M9.5 16l-1.5 3M14.5 16l1.5 3\"/>"
const FINDS := {
	"explored": "<path d=\"M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z\"/><path d=\"M9 4v14M15 6v14\"/>",
	"coin": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/>",
	"town": "<path d=\"M4 20V10l4-3 4 3v10M12 20v-7l4-3 4 3v7M3 20h18\"/><path d=\"M8 20v-3M16 20v-3\"/>",
	"dock": "<circle cx=\"12\" cy=\"5\" r=\"2\"/><path d=\"M12 7v13M8 11h8M5 14a7 7 0 0 0 14 0\"/>",
	"waystation": "<path d=\"M9 21V8M15 21V8M7 8h10M8 5h8M6 21h12\"/>",
	"resource": "<path d=\"M7 4h10l4 5-9 11L3 9z\"/><path d=\"M3 9h18M12 20L9 9l3-5 3 5z\"/>",
	"empire": "<path d=\"M6 21V4M6 4h11l-2 4 2 4H6\"/>",
}
## depositIconKey -> the art file (FARM shows food).
const DEPOSIT_ART := {
	"FARM": "res://icons/food-96.png",
	"FISH": "res://icons/resources/fish-96.png",
	"TITANIUM": "res://icons/resources/titanium-96.png",
	"GEMS": "res://icons/simple/crystal.svg",
	"UMBRITE": "res://icons/resources/umbrite-96.png",
	"LUXURY_BIOTA": "res://icons/resources/luxury-biota-96.png",
	"PRECURSOR_SALVAGE": "res://icons/resources/precursor-salvage-96.png",
}

static var _cache := {}


static func _body(kind: String) -> String:
	if kind == "drone":
		return DRONE
	if kind == "defense":
		return "<g transform=\"translate(12 11.4) scale(0.2)\"><path d=\"%s\" fill=\"currentColor\" stroke=\"none\"/><path d=\"%s\" stroke=\"#0b1720\" stroke-width=\"6\"/></g>" % [FIST_SILHOUETTE, FIST_CUTS]
	return String(FINDS.get(kind, FINDS["resource"]))


## The icon `kind` ("drone" or a find kind) at `px` pixels in `color`.
static func texture(kind: String, color: Color, px: int) -> Texture2D:
	var key := "%s|%s|%d" % [kind, color.to_html(), px]
	if _cache.has(key):
		return _cache[key]
	var svg := "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">%s</svg>" % _body(kind)
	svg = svg.replace("currentColor", "#" + color.to_html(false))
	var image := Image.new()
	# Drawn at twice the size so it stays crisp when scaled down.
	image.load_svg_from_string(svg, px * 2.0 / 24.0)
	if color.a < 1.0:
		image.convert(Image.FORMAT_RGBA8)
		for y in image.get_height():
			for x in image.get_width():
				var pixel := image.get_pixel(x, y)
				image.set_pixel(x, y, Color(pixel, pixel.a * color.a))
	var made := ImageTexture.create_from_image(image)
	_cache[key] = made
	return made


static func node(kind: String, color: Color, px: int) -> TextureRect:
	var rect := TextureRect.new()
	rect.texture = texture(kind, color, px)
	rect.custom_minimum_size = Vector2(px, px)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return rect


## A resource's chip art, or null when it has none (the gem icon is used).
static func deposit(resource: String, px: int) -> TextureRect:
	if not DEPOSIT_ART.has(resource) or not ResourceLoader.exists(DEPOSIT_ART[resource]):
		return null
	var rect := TextureRect.new()
	rect.texture = load(DEPOSIT_ART[resource])
	rect.custom_minimum_size = Vector2(px, px)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return rect
