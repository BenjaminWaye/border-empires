class_name HudScreenRanksTrack
extends Control
## One victory path's track on Ranks (.v2r-track in client-hud-v2-ranks.ts):
## the rail from Start to the gold win line, with House crests placed at
## their share of the way. Crests that would overlap step into lanes above
## and below the rail and leave a tick where they really are
## (client-hud-v2-ranks-lanes.ts).

const LANE_GAP_SHARE := 0.08
const LANE_STEP := 34.0
const LANE_ORDER := [0, -1, 1, -2, 2, -3, 3]
const RAIL := Color(0.165, 0.141, 0.106)
const CREST_INK := Color(0.965, 0.925, 0.831)
const FALLBACK := Color(0.353, 0.282, 0.157)

## Each: share, priority, kind ("lead" | "rival" | "you"), color, holding,
## texture (or null), letters, title. assign() adds "lane".
var pins: Array = []


## Lane per pin: 0 on the rail, negative above, positive below.
static func assign(list: Array) -> int:
	var order := range(list.size())
	order.sort_custom(func(a: int, b: int) -> bool:
		if list[a]["share"] != list[b]["share"]:
			return list[a]["share"] > list[b]["share"]
		return list[a]["priority"] > list[b]["priority"])
	var slot := 0
	var deepest := 0
	for i in order.size():
		var near: bool = i > 0 and float(list[order[i - 1]]["share"]) - float(list[order[i]]["share"]) < LANE_GAP_SHARE
		slot = slot + 1 if near else 0
		var lane: int = LANE_ORDER[slot % LANE_ORDER.size()]
		list[order[i]]["lane"] = lane
		deepest = maxi(deepest, absi(lane))
	return deepest


func setup(list: Array) -> void:
	pins = list
	var deepest := assign(pins)
	custom_minimum_size = Vector2(60, 44.0 + deepest * 2.0 * LANE_STEP)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_SHRINK_CENTER
	mouse_filter = Control.MOUSE_FILTER_PASS
	resized.connect(queue_redraw)


func _rect_of(pin: Dictionary) -> Rect2:
	var side := 26.0 if pin["kind"] == "rival" else 34.0
	var centre := Vector2(float(pin["share"]) * size.x, size.y * 0.5 + float(pin["lane"]) * LANE_STEP)
	return Rect2((centre - Vector2(side, side) * 0.5).round(), Vector2(side, side))


func _get_tooltip(at: Vector2) -> String:
	var found := ""
	var best := -1
	for pin: Dictionary in pins:
		if _rect_of(pin).has_point(at) and 10 - absi(pin["lane"]) > best:
			best = 10 - absi(pin["lane"])
			found = String(pin["title"])
	return found


func _draw() -> void:
	var mid := roundf(size.y * 0.5)
	draw_rect(Rect2(0, mid - 4, size.x, 8), RAIL)
	draw_rect(Rect2(0.5, mid - 3.5, size.x - 1.0, 7), HudKit.LINE, false, 1.0)
	draw_rect(Rect2(size.x - 3, 0, 3, size.y), HudKit.GOLD)
	for pin: Dictionary in pins:
		if int(pin["lane"]) != 0:
			var x := roundf(float(pin["share"]) * size.x - 1.5)
			draw_rect(Rect2(x - 1, mid - 8, 5, 16), Color(0, 0, 0, 0.6))
			draw_rect(Rect2(x, mid - 7, 3, 14), pin["color"])
	var order := pins.duplicate()
	order.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return absi(a["lane"]) > absi(b["lane"]))
	for pin: Dictionary in order:
		_draw_crest(pin)


func _draw_crest(pin: Dictionary) -> void:
	var rect := _rect_of(pin)
	var rival: bool = pin["kind"] == "rival"
	var you: bool = pin["kind"] == "you"
	var alpha := 0.85 if rival else 1.0
	if you:
		var ring := StyleBoxFlat.new()
		ring.bg_color = Color(HudKit.GOLD_HI, 0.35)
		ring.set_corner_radius_all(10)
		draw_style_box(ring, rect.grow(3))
	var face := StyleBoxFlat.new()
	face.bg_color = Color(pin["color"], alpha)
	face.border_color = Color(HudKit.GOLD_HI if you else HudKit.TEXT, alpha)
	face.set_border_width_all(1 if rival else 2)
	face.set_corner_radius_all(7)
	face.anti_aliasing = true
	if not you:
		face.shadow_color = Color(0, 0, 0, 0.5 * alpha)
		face.shadow_size = 8
		face.shadow_offset = Vector2(0, 3)
	draw_style_box(face, rect)
	if pin["holding"]:
		var around := rect.grow(4.5)
		var corners := [around.position, Vector2(around.end.x, around.position.y), around.end, Vector2(around.position.x, around.end.y)]
		for i in 4:
			draw_dashed_line(corners[i], corners[(i + 1) % 4], HudKit.RED_HI, 3.0, 6.0)
	var texture: Texture2D = pin["texture"]
	if texture != null:
		var glyph := 15.0 if rival else 20.0
		draw_texture_rect(texture, Rect2(rect.get_center() - Vector2(glyph, glyph) * 0.5, Vector2(glyph, glyph)), false, Color(1, 1, 1, alpha))
		return
	var letters := String(pin["letters"])
	var two := letters.length() > 1
	var px := (10 if two else 11) if rival else (12 if two else 14)
	var font: Font = HudKit.title_font
	var text_size := font.get_string_size(letters, HORIZONTAL_ALIGNMENT_LEFT, -1, px)
	var at := rect.get_center() + Vector2(-text_size.x * 0.5, (font.get_ascent(px) - font.get_descent(px)) * 0.5)
	draw_string(font, at + Vector2(0, 1), letters, HORIZONTAL_ALIGNMENT_LEFT, -1, px, Color(0, 0, 0, 0.6 * alpha))
	draw_string(font, at, letters, HORIZONTAL_ALIGNMENT_LEFT, -1, px, Color(CREST_INK, alpha))
