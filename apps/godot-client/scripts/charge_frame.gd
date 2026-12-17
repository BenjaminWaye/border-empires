class_name ChargeFrame
extends StyleBox
## The card frame (.hc-frame in client-house-charge-cards.css): a 7 px rounded
## box filled with `linear-gradient(160deg, hi, frame 45%, lo)` under
## `repeating-linear-gradient(135deg, rgba(255,255,255,.05) 0 2px, transparent 2px 7px)`.
## The three-stop gradient is a GradientTexture2D laid over the polygon by UV;
## the stripes are a tiny repeating texture (period 7 px along the 135 degree line).

var hi := Color.WHITE
var mid := Color.GRAY
var lo := Color.BLACK
var radius := 7.0
var _texture: GradientTexture2D  # kept so the canvas item's texture stays alive
static var _stripes: ImageTexture


static func make(colors: Array, pad: float) -> ChargeFrame:
	var box := ChargeFrame.new()
	box.hi = colors[1]
	box.mid = colors[0]
	box.lo = colors[2]
	for side in [SIDE_LEFT, SIDE_RIGHT, SIDE_TOP, SIDE_BOTTOM]:
		box.set_content_margin(side, pad)
	return box


static func _stripe_texture() -> ImageTexture:
	if _stripes == null:
		# One period along x + y is 7 / sin(45 degrees) = 9.9 px: ten columns, the first 2.83 px lit.
		var image := Image.create(10, 10, false, Image.FORMAT_RGBA8)
		for y in 10:
			for x in 10:
				image.set_pixel(x, y, Color(1, 1, 1, 0.05) if fposmod(x + y + 0.5, 10.0) < 2.83 else Color(1, 1, 1, 0))
		_stripes = ImageTexture.create_from_image(image)
	return _stripes


func _draw(item: RID, rect: Rect2) -> void:
	if rect.size.x < 2.0 or rect.size.y < 2.0:
		return
	var outline := FlowGradientBox.make(hi, lo, Color.TRANSPARENT, radius)._outline(rect, 0.0)
	var gradient := Gradient.new()
	gradient.colors = PackedColorArray([hi, mid, lo])
	gradient.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	# CSS 160 degrees: the line runs (sin, -cos) through the centre, corners at 0 and 1.
	var turn := deg_to_rad(160.0)
	var along := Vector2(sin(turn), -cos(turn))
	var length := absf(rect.size.x * along.x) + absf(rect.size.y * along.y)
	var texture := GradientTexture2D.new()
	_texture = texture
	texture.gradient = gradient
	texture.width = 4
	texture.height = 256
	texture.fill_from = Vector2(0, 0)
	texture.fill_to = Vector2(0, 1)
	var uvs := PackedVector2Array()
	for point in outline:
		uvs.append(Vector2(0.5, clampf((point - rect.get_center()).dot(along) / length + 0.5, 0.0, 1.0)))
	RenderingServer.canvas_item_add_polygon(item, outline, PackedColorArray([Color.WHITE]), uvs, texture.get_rid())
	var stripe_uvs := PackedVector2Array()
	for point in outline:
		stripe_uvs.append((point - rect.position) / 10.0)
	RenderingServer.canvas_item_set_default_texture_repeat(item, RenderingServer.CANVAS_ITEM_TEXTURE_REPEAT_ENABLED)
	RenderingServer.canvas_item_add_polygon(item, outline, PackedColorArray([Color.WHITE]), stripe_uvs, _stripe_texture().get_rid())
