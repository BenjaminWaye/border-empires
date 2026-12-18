class_name FlowGradientBox
extends StyleBox
## A rounded box filled top to bottom with a CSS linear-gradient, with a
## border and an optional drop shadow or glow: what StyleBoxFlat cannot draw.
## Used for the web's `.panel-btn`, panel and card backgrounds.

@export var top := Color.BLACK
@export var bottom := Color.BLACK
@export var border := Color.TRANSPARENT
@export var border_width := 1.0
## Corner radii: top-left, top-right, bottom-right, bottom-left.
@export var radii := [0.0, 0.0, 0.0, 0.0]
@export var shadow := Color.TRANSPARENT
@export var shadow_size := 0.0
@export var shadow_offset := Vector2.ZERO
## A second colour pair drawn over the first (the web's sheen layers).
@export var over_top := Color.TRANSPARENT
@export var over_bottom := Color.TRANSPARENT
@export var over_stop := 1.0
## The main gradient's CSS angle in degrees: 180 runs `top` to `bottom`
## straight down, 145 from the top-left corner to the bottom-right.
@export var angle_deg := 180.0
## A 1px line just inside the border (CSS `inset 0 0 0 1px`).
@export var inner := Color.TRANSPARENT


static func make(top_color: Color, bottom_color: Color, border_color: Color, radius := 0.0, pad_x := 0.0, pad_y := 0.0) -> FlowGradientBox:
	var style := FlowGradientBox.new()
	style.top = top_color
	style.bottom = bottom_color
	style.border = border_color
	style.radii = [radius, radius, radius, radius]
	style.content_margin_left = pad_x
	style.content_margin_right = pad_x
	style.content_margin_top = pad_y
	style.content_margin_bottom = pad_y
	return style


func _outline(rect: Rect2, inset: float) -> PackedVector2Array:
	var points := PackedVector2Array()
	var box := rect.grow(-inset)
	var corners := [box.position, Vector2(box.end.x, box.position.y), box.end, Vector2(box.position.x, box.end.y)]
	var signs := [Vector2(1, 1), Vector2(-1, 1), Vector2(-1, -1), Vector2(1, -1)]
	for i in 4:
		var radius := maxf(0.0, minf(float(radii[i]) - inset, minf(box.size.x, box.size.y) * 0.5))
		if radius < 0.5:
			points.append(corners[i])
			continue
		var centre: Vector2 = corners[i] + signs[i] * radius
		var steps := 6
		for step in steps + 1:
			var angle := PI + i * PI * 0.5 + (PI * 0.5) * step / steps
			var point := centre + Vector2(cos(angle), sin(angle)) * radius
			# A radius of half the side makes one arc end where the next starts:
			# a repeated point breaks triangulation, so it is dropped.
			if points.is_empty() or points[points.size() - 1].distance_to(point) > 0.01:
				points.append(point)
	if points.size() > 2 and points[0].distance_to(points[points.size() - 1]) <= 0.01:
		points.remove_at(points.size() - 1)
	return points


func _fill(item: RID, rect: Rect2, points: PackedVector2Array, from: Color, to: Color, stop := 1.0, angled := false) -> void:
	if from.a <= 0.0 and to.a <= 0.0:
		return
	var colors := PackedColorArray()
	# CSS gradient line: through the centre at `angle_deg`, long enough that the
	# corners sit at 0 and 1; colour is linear in position, so per-vertex is exact.
	var turn := deg_to_rad(angle_deg)
	var along := Vector2(sin(turn), -cos(turn))
	var length := maxf(1.0, absf(rect.size.x * along.x) + absf(rect.size.y * along.y))
	for point in points:
		var t := clampf((point.y - rect.position.y) / maxf(1.0, rect.size.y * stop), 0.0, 1.0)
		if angled and not is_equal_approx(angle_deg, 180.0):
			t = clampf((point - rect.get_center()).dot(along) / length + 0.5, 0.0, 1.0)
		colors.append(from.lerp(to, t))
	RenderingServer.canvas_item_add_polygon(item, points, colors)


func _draw(item: RID, rect: Rect2) -> void:
	if rect.size.x < 2.0 or rect.size.y < 2.0:
		return
	if shadow.a > 0.0 and shadow_size > 0.0:
		var rings := 6
		for ring in rings:
			var grow := shadow_size * (ring + 1) / rings
			var tint := Color(shadow, shadow.a / rings * 0.7)
			var outer := _outline(Rect2(rect.position + shadow_offset, rect.size), -grow)
			RenderingServer.canvas_item_add_polygon(item, outer, PackedColorArray([tint]))
	var outline := _outline(rect, 0.0)
	_fill(item, rect, outline, top, bottom, 1.0, true)
	_fill(item, rect, outline, over_top, over_bottom, over_stop)
	if border.a > 0.0 and border_width > 0.0:
		var edge := _outline(rect, border_width * 0.5)
		edge.append(edge[0])
		RenderingServer.canvas_item_add_polyline(item, edge, PackedColorArray([border]), border_width, true)
	if inner.a > 0.0:
		var ring := _outline(rect, border_width + 0.5)
		ring.append(ring[0])
		RenderingServer.canvas_item_add_polyline(item, ring, PackedColorArray([inner]), 1.0, true)


func _get_style_margin(_side: Side) -> float:
	return 0.0
