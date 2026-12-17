class_name ChargeArt
extends RefCounted
## House Charge card art and colours (client-house-charge-cards.css,
## client-house-charge-emblems.ts): the frame colours per kind, each kind's
## emblem (the web's SVG, in FullscreenCardArt.EMBLEMS, drawn in the card's
## frame colours as the .hc-art-cells rule does) and the art window's backdrop.

const FRAMES := {
	"CHARTER": ["8a5a2b", "c99158", "4a2d14"],
	"SEAT": ["a8812f", "e0bd6a", "5c4314"],
	"SURVEY": ["2f6481", "5e9cbc", "173447"],
	"DESERT": ["b8925a", "e3c48d", "6e5126"],
	"TUNDRA": ["9fb3ba", "eef3f5", "5a6b72"],
	"METROPOLIS": ["6e6a5c", "b7b09a", "36332b"],
	"CORRECTION": ["8a2f26", "c96a55", "45150f"],
	"RELIC": ["5d3b8c", "9a74d1", "2b1846"],
}
const ART_TOP := Color("31402b")
const ART_BOTTOM := Color("1b241a")
const BRASS_100 := Color("f4dfa6")
const BRASS_300 := Color("d9ad52")
const BRASS_700 := Color("8a611f")

static var _textures := {}
static var _backdrop: GradientTexture2D


## [frame, hi, lo] colours for a kind.
static func frame(kind: String) -> Array:
	var codes: Array = FRAMES.get(kind, FRAMES["CHARTER"])
	return [Color(codes[0]), Color(codes[1]), Color(codes[2])]


## The kind's emblem drawn in its card's colours, rasterised once.
static func emblem(kind: String) -> Texture2D:
	if _textures.has(kind):
		return _textures[kind]
	var svg := String(FullscreenCardArt.EMBLEMS.get(kind, ""))
	if svg == "":
		return null
	var colours := FRAMES.get(kind, FRAMES["CHARTER"]) as Array
	svg = svg.replace('<g fill="#000000">', '<g fill="#%s" stroke="#%s" stroke-width="0.06">' % [colours[1], colours[2]])
	var image := Image.new()
	if image.load_svg_from_string(svg, 16.0) != OK:
		return null
	var texture := ImageTexture.create_from_image(image)
	_textures[kind] = texture
	return texture


## .hc-art: radial-gradient(ellipse at 50% 40%, #31402b, #1b241a 75%).
static func backdrop() -> GradientTexture2D:
	if _backdrop == null:
		var gradient := Gradient.new()
		gradient.colors = PackedColorArray([ART_TOP, ART_BOTTOM, ART_BOTTOM])
		gradient.offsets = PackedFloat32Array([0.0, 0.75, 1.0])
		_backdrop = GradientTexture2D.new()
		_backdrop.gradient = gradient
		_backdrop.fill = GradientTexture2D.FILL_RADIAL
		_backdrop.fill_from = Vector2(0.5, 0.4)
		_backdrop.fill_to = Vector2(0.5, 1.2)
		_backdrop.width = 128
		_backdrop.height = 128
	return _backdrop


## A parchment bar (.hc-bar): linear-gradient(#f6eedb, #ddcfae), 5px corners, a thin dark edge.
static func bar_box(pad_x := 9.0, pad_y := 6.0) -> FlowGradientBox:
	var box := FlowGradientBox.make(Color("f6eedb"), Color("ddcfae"), Color(0, 0, 0, 0.45), 5.0, pad_x, pad_y)
	return box


## The card's text panel (.hc-text): linear-gradient(#efe4cc, #e2d3b1).
static func text_box(pad_x := 11.0, pad_y := 9.0) -> FlowGradientBox:
	return FlowGradientBox.make(Color("efe4cc"), Color("e2d3b1"), Color(0, 0, 0, 0.45), 4.0, pad_x, pad_y)


## The shared card back (.hc-card.is-back .is-mini, client-house-charge-cards.css): a #0f0d0a case, a
## gold-leaf frame (160 degrees, brass-100 to brass-700), diagonal ribs (45 degrees, a dark rib then a
## light rib, each lit in the middle and dark at its edges), light from above and shade below, and the
## brass cog on a dark plate with a gold rim. Drawn per pixel at 4x for a 20 x 28 card.
static func back_texture(k := 1) -> Texture2D:
	if _backs.has(k):
		return _backs[k]
	var w := 80 * k
	var h := 112 * k
	var rib := 10.0 * k
	var image := Image.create(w, h, false, Image.FORMAT_RGBA8)
	var dark := [Color("071226"), Color("163460"), Color("071226")]
	var light := [Color("10305a"), Color("5d9ad6"), Color("10305a")]
	var face := Rect2(14 * k, 14 * k, 52 * k, 84 * k)
	var centre := face.get_center()
	var plate := face.size.x * 0.8 * 0.5
	var cog := face.size.x * 0.62
	var pad := 8.0 * k
	for y in h:
		for x in w:
			var p := Vector2(x + 0.5, y + 0.5)
			var out := Color(0, 0, 0, 0)
			if _in_round(p, Rect2(0, 0, w, h), 12.0 * k):
				out = Color("0f0d0a")
				if _in_round(p, Rect2(pad, pad, w - 2.0 * pad, h - 2.0 * pad), 8.0 * k):
					var t := clampf(((p.x - pad) * 0.342 + (p.y - pad) * 0.94) / (h - 2.0 * pad), 0.0, 1.0)
					out = BRASS_100.lerp(Color("d9ad52"), t / 0.45) if t < 0.45 else Color("d9ad52").lerp(BRASS_700, (t - 0.45) / 0.55)
					if _in_round(p, face, 4.0 * k):
						out = _rib(p, face, rib, dark, light)
						var d := p.distance_to(centre)
						if d <= plate:
							out = Color("d9ad52") if d > plate - 4.0 * k else Color("12274a").lerp(Color("060d1c"), clampf(d / (plate * 0.7), 0.0, 1.0))
							if d <= plate - 4.0 * k and _in_cog(p - centre, cog):
								out = Color("0a1530") if d < cog * 0.113 else Color("d9ad52")
			image.set_pixel(x, y, out)
	var texture := ImageTexture.create_from_image(image)
	_backs[k] = texture
	return texture


static var _backs := {}


static func _in_round(p: Vector2, rect: Rect2, radius: float) -> bool:
	if not rect.has_point(p):
		return false
	var inner := rect.grow(-radius)
	var nearest := Vector2(clampf(p.x, inner.position.x, inner.end.x), clampf(p.y, inner.position.y, inner.end.y))
	return p.distance_to(nearest) <= radius


static func _rib(p: Vector2, face: Rect2, rib: float, dark: Array, light: Array) -> Color:
	var along := ((p.x - face.position.x) - (p.y - face.position.y)) * 0.7071 + face.size.y * 0.7071
	var phase := fposmod(along, rib * 2.0)
	var tones: Array = dark if phase < rib else light
	var f := fposmod(phase, rib) / rib
	var colour: Color = (tones[0] as Color).lerp(tones[1], f * 2.0) if f < 0.5 else (tones[1] as Color).lerp(tones[2], (f - 0.5) * 2.0)
	var v := (p.y - face.position.y) / face.size.y
	if v < 0.35:
		colour = colour.lerp(Color.WHITE, 0.1 * (1.0 - v / 0.35))
	elif v > 0.65:
		colour = colour.lerp(Color.BLACK, 0.35 * (v - 0.65) / 0.35)
	return colour


## .sp-cog: a wheel of 0.27 of the extent with eight teeth out to 0.35.
static func _in_cog(offset: Vector2, extent: float) -> bool:
	var d := offset.length()
	if d <= extent * 0.27:
		return true
	if d > extent * 0.35:
		return false
	var angle := fposmod(atan2(offset.y, offset.x) + PI / 2.0, TAU)
	return fposmod(angle, deg_to_rad(45.0)) < deg_to_rad(22.5)
